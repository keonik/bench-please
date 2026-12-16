#if !SQLITE
using System.Data;
using System.Threading.Channels;
using Npgsql;
using NpgsqlTypes;

namespace BenchPlease;

// Each lane is one connection with its commands prepared once and reused. Renting a connection from Npgsql's own pool means
// building and re-preparing a command for every query.
public sealed class PostgresStore(Channel<PostgresStore.Lane> free) : IStore
{
    public sealed record Lane(NpgsqlCommand Genre, NpgsqlCommand Book, NpgsqlCommand BooksIn, NpgsqlCommand Review, NpgsqlCommand Save, NpgsqlCommand Remove)
    {
        public static async Task<Lane> Open(NpgsqlConnection conn) => new(
            await Prepare(conn, Sql.Genre, Text()),
            await Prepare(conn, Sql.Book, Text()),
            await Prepare(conn, Sql.BooksIn, Text()),
            await Prepare(conn, Sql.Review, Text()),
            await Prepare(conn, Sql.Save, Text(), new NpgsqlParameter<int>(), Text(), new NpgsqlParameter<long>()),
            await Prepare(conn, Sql.Remove, Text()));
    }

    public static async Task<IStore> Open(string url, int size)
    {
        var u = new Uri(url);
        var db = new NpgsqlSlimDataSourceBuilder(new NpgsqlConnectionStringBuilder
        {
            Host = u.Host,
            Port = u.Port < 0 ? 5432 : u.Port,
            Username = u.UserInfo,
            Database = u.AbsolutePath[1..],
            MaxPoolSize = size,
        }.ConnectionString).Build();
        var free = Channel.CreateUnbounded<Lane>();
        for (var i = 0; i < size; i++) free.Writer.TryWrite(await Lane.Open(await db.OpenConnectionAsync()));
        return new PostgresStore(free);
    }

    private static NpgsqlParameter<string> Text() => new() { NpgsqlDbType = NpgsqlDbType.Text };

    private static async Task<NpgsqlCommand> Prepare(NpgsqlConnection conn, string sql, params NpgsqlParameter[] args)
    {
        var cmd = new NpgsqlCommand(sql, conn);
        foreach (var arg in args) cmd.Parameters.Add(arg);
        await cmd.PrepareAsync();
        return cmd;
    }

    private static void Set<T>(NpgsqlCommand cmd, int i, T value) => ((NpgsqlParameter<T>)cmd.Parameters[i]).TypedValue = value;

    private static Book ReadBook(NpgsqlDataReader r) =>
        new(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetInt32(4), r.GetInt32(5), r.GetString(6), r.GetBoolean(7));

    private async ValueTask<T?> One<T>(Func<Lane, NpgsqlCommand> pick, string key, Func<NpgsqlDataReader, T> read) where T : class
    {
        var lane = await free.Reader.ReadAsync();
        try
        {
            var cmd = pick(lane);
            Set(cmd, 0, key);
            await using var r = await cmd.ExecuteReaderAsync(CommandBehavior.SingleRow);
            return await r.ReadAsync() ? read(r) : null;
        }
        finally
        {
            free.Writer.TryWrite(lane);
        }
    }

    public ValueTask<GenreRow?> Genre(string code) => One(static l => l.Genre, code, static r => new GenreRow(r.GetString(0), r.GetString(1), r.GetString(2)));

    public ValueTask<Book?> Book(string isbn) => One(static l => l.Book, isbn, static r => ReadBook(r));

    public ValueTask<Review?> Review(string isbn) => One(static l => l.Review, isbn, static r => new Review(r.GetString(0), r.GetInt32(1), r.GetString(2)));

    public async ValueTask<List<Book>> BooksIn(string code)
    {
        var lane = await free.Reader.ReadAsync();
        try
        {
            Set(lane.BooksIn, 0, code);
            await using var r = await lane.BooksIn.ExecuteReaderAsync();
            var books = new List<Book>(20);
            while (await r.ReadAsync()) books.Add(ReadBook(r));
            return books;
        }
        finally
        {
            free.Writer.TryWrite(lane);
        }
    }

    public async ValueTask SaveReview(string isbn, int rating, string body, long now)
    {
        var lane = await free.Reader.ReadAsync();
        try
        {
            Set(lane.Save, 0, isbn);
            Set(lane.Save, 1, rating);
            Set(lane.Save, 2, body);
            Set(lane.Save, 3, now);
            await lane.Save.ExecuteNonQueryAsync();
        }
        finally
        {
            free.Writer.TryWrite(lane);
        }
    }

    public async ValueTask<bool> RemoveReview(string isbn)
    {
        var lane = await free.Reader.ReadAsync();
        try
        {
            Set(lane.Remove, 0, isbn);
            return await lane.Remove.ExecuteNonQueryAsync() > 0;
        }
        finally
        {
            free.Writer.TryWrite(lane);
        }
    }
}
#endif
