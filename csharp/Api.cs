using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.Json.Serialization.Metadata;

namespace BenchPlease;

public sealed record GenreRow(string Code, string Name, string Section);
public sealed record Genre(string Code, string Name, string Section, string Shelf);
public sealed record Book(string Isbn, string Title, string Author, string Genre, int Pages, int PriceCents, string Published, bool InStock);
public sealed record Books([property: JsonPropertyName("books")] List<Book> Items);
public sealed record Review(string Isbn, int Rating, string Body);
public sealed record SavedReview(string Isbn, int Rating, string Body, bool Saved);
public sealed record RemovedReview(string Isbn, bool Removed);
public sealed record ReviewInput(double? Rating, string? Body);
public readonly record struct Reply(int Status, byte[] Json);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(Genre))]
[JsonSerializable(typeof(Book))]
[JsonSerializable(typeof(Books))]
[JsonSerializable(typeof(Review))]
[JsonSerializable(typeof(SavedReview))]
[JsonSerializable(typeof(RemovedReview))]
[JsonSerializable(typeof(ReviewInput))]
public sealed partial class Wire : JsonSerializerContext;

public interface IStore
{
    ValueTask<GenreRow?> Genre(string code);
    ValueTask<Book?> Book(string isbn);
    ValueTask<List<Book>> BooksIn(string code);
    ValueTask<Review?> Review(string isbn);
    ValueTask SaveReview(string isbn, int rating, string body, long now);
    ValueTask<bool> RemoveReview(string isbn);
}

public static class Sql
{
    private const string BookColumns = "select isbn, title, author, genre_code, pages, price_cents, published, in_stock from books ";
    public const string Genre = "select code, name, section from genres where code = $1";
    public const string Book = BookColumns + "where isbn = $1";
    public const string BooksIn = BookColumns + "where genre_code = $1 order by isbn limit 20";
    public const string Review = "select isbn, rating, body from reviews where isbn = $1";
    public const string Save = "insert into reviews (isbn, rating, body, updated_at) values ($1, $2, $3, $4) on conflict (isbn) do update set rating = excluded.rating, body = excluded.body, updated_at = excluded.updated_at";
    public const string Remove = "delete from reviews where isbn = $1";
}

public sealed class Api(IStore store)
{
    private static readonly Wire Json = new(new JsonSerializerOptions(Wire.Default.Options) { Encoder = new RawJsonEncoder() });

    public static readonly Reply Health = new(200, "{\"ok\":true}"u8.ToArray());
    public static readonly Reply NotFound = new(404, "{\"error\":\"Not found\"}"u8.ToArray());
    public static readonly Reply InternalError = new(500, "{\"error\":\"Internal error\"}"u8.ToArray());
    private static readonly Reply NoGenre = new(404, "{\"error\":\"Genre not found\"}"u8.ToArray());
    private static readonly Reply NoBook = new(404, "{\"error\":\"Book not found\"}"u8.ToArray());
    private static readonly Reply NoReview = new(404, "{\"error\":\"Review not found\"}"u8.ToArray());
    private static readonly Reply InvalidIsbn = new(400, "{\"error\":\"Invalid ISBN\"}"u8.ToArray());
    private static readonly Reply InvalidReview = new(400, "{\"error\":\"Invalid review\"}"u8.ToArray());

    private static Reply Ok<T>(T value, JsonTypeInfo<T> type) => new(200, JsonSerializer.SerializeToUtf8Bytes(value, type));

    private static bool ValidIsbn(string s) => s.Length == 13 && !s.AsSpan().ContainsAnyExceptInRange('0', '9');

    public async ValueTask<Reply> Genre(string code)
    {
        if (await store.Genre(code.ToUpperInvariant()) is not { } g) return NoGenre;
        var floor = g.Section switch { "fiction" => "1", "nonfiction" => "2", _ => "3" };
        return Ok(new Genre(g.Code, g.Name, g.Section, $"{floor}-{g.Code}"), Json.Genre);
    }

    public async ValueTask<Reply> BooksIn(string code) => Ok(new Books(await store.BooksIn(code.ToUpperInvariant())), Json.Books);

    public async ValueTask<Reply> Book(string isbn)
    {
        if (!ValidIsbn(isbn)) return InvalidIsbn;
        return await store.Book(isbn) is { } book ? Ok(book, Json.Book) : NoBook;
    }

    public async ValueTask<Reply> Review(string isbn)
    {
        if (!ValidIsbn(isbn)) return InvalidIsbn;
        return await store.Review(isbn) is { } review ? Ok(review, Json.Review) : NoReview;
    }

    public async ValueTask<Reply> SaveReview(string isbn, Stream raw)
    {
        if (!ValidIsbn(isbn)) return InvalidIsbn;
        ReviewInput? input;
        try
        {
            input = await JsonSerializer.DeserializeAsync(raw, Json.ReviewInput);
        }
        catch (JsonException)
        {
            return InvalidReview;
        }
        if (input is not { Rating: >= 1 and <= 5, Body: { Length: >= 1 and <= 500 } body }) return InvalidReview;
        var rating = (int)input.Rating.Value;
        if (rating != input.Rating.Value) return InvalidReview;
        if (await store.Book(isbn) is null) return NoBook;
        await store.SaveReview(isbn, rating, body, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        return Ok(new SavedReview(isbn, rating, body, true), Json.SavedReview);
    }

    public async ValueTask<Reply> RemoveReview(string isbn)
    {
        if (!ValidIsbn(isbn)) return InvalidIsbn;
        return await store.RemoveReview(isbn) ? Ok(new RemovedReview(isbn, true), Json.RemovedReview) : NoReview;
    }
}
