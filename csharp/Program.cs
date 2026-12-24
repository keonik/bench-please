using BenchPlease;

static string Env(string name, string fallback) => Environment.GetEnvironmentVariable(name) is { Length: > 0 } v ? v : fallback;

#if SQLITE
IStore store = new SqliteStore(Env("SQLITE_FILE", "/data/shop.db"));
#else
IStore store = await PostgresStore.Open(Env("DATABASE_URL", ""), int.Parse(Env("POOL", "10")));
#endif
var api = new Api(store);

var builder = WebApplication.CreateSlimBuilder(args);
builder.Logging.ClearProviders();
builder.WebHost.UseSockets(o => o.UnsafePreferInlineScheduling = Env("KESTREL_INLINE", "0") == "1");
builder.WebHost.ConfigureKestrel(o =>
{
    o.AddServerHeader = false;
    o.ListenAnyIP(int.Parse(Env("PORT", "8080")));
});
var app = builder.Build();

app.Use((c, next) => HasExactCase(c.Request.Path.Value ?? "") ? next(c) : Send(c, Api.NotFound));

static Task Send(HttpContext c, Reply r)
{
    c.Response.StatusCode = r.Status;
    c.Response.ContentType = "application/json";
    c.Response.ContentLength = r.Json.Length;
    return c.Response.BodyWriter.WriteAsync(r.Json).AsTask();
}

static bool HasExactCase(string path) =>
    (path == "/health" || path.StartsWith("/books/", StringComparison.Ordinal) || path.StartsWith("/reviews/", StringComparison.Ordinal)
        || path.StartsWith("/genre/", StringComparison.Ordinal))
    && (path.AsSpan().Count('/') < 3 || !path.EndsWith("/books", StringComparison.OrdinalIgnoreCase) || path.EndsWith("/books", StringComparison.Ordinal));

static RequestDelegate Handle(Func<HttpContext, ValueTask<Reply>> handler) => async c =>
{
    Reply reply;
    try
    {
        reply = await handler(c);
    }
    catch (Exception e)
    {
        Console.Error.WriteLine(e.Message);
        reply = Api.InternalError;
    }
    await Send(c, reply);
};

static string Arg(HttpContext c, string name) => (string)c.Request.RouteValues[name]!;

app.MapGet("/health", c => Send(c, Api.Health));
app.MapGet("/genre/{code}", Handle(c => api.Genre(Arg(c, "code"))));
app.MapGet("/genre/{code}/books", Handle(c => api.BooksIn(Arg(c, "code"))));
app.MapGet("/books/{isbn}", Handle(c => api.Book(Arg(c, "isbn"))));
app.MapGet("/reviews/{isbn}", Handle(c => api.Review(Arg(c, "isbn"))));
app.MapPut("/reviews/{isbn}", Handle(c => api.SaveReview(Arg(c, "isbn"), c.Request.Body)));
app.MapDelete("/reviews/{isbn}", Handle(c => api.RemoveReview(Arg(c, "isbn"))));
app.Map("/{**path}", (RequestDelegate)(c => Send(c, Api.NotFound)));
foreach (var path in new[] { "/health", "/books/{isbn}", "/reviews/{isbn}", "/genre/{code}", "/genre/{code}/books" })
    app.Map(path, (RequestDelegate)(c => Send(c, Api.NotFound)));

await app.RunAsync();
