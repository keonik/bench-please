#if SQLITE
using Microsoft.Data.Sqlite;

namespace BenchPlease;

// One connection behind a lock: the benchmark gives each service one CPU, so a pool would only add hand-offs.
public sealed class SqliteStore : IStore
{
    private readonly Lock gate = new();
    private readonly SqliteConnection conn;
    private readonly SqliteCommand genre, book, booksIn, review, save, remove;

    public SqliteStore(string file)
    {
        conn = new SqliteConnection(new SqliteConnectionStringBuilder { DataSource = file, Pooling = false }.ConnectionString);
        conn.Open();
        using (var setup = conn.CreateCommand())
        {
            setup.CommandText = "pragma journal_mode = wal; pragma synchronous = normal; pragma foreign_keys = on;";
            setup.ExecuteNonQuery();
        }
        (genre, book, booksIn) = (Prepare(Sql.Genre), Prepare(Sql.Book), Prepare(Sql.BooksIn));
        (review, save, remove) = (Prepare(Sql.Review), Prepare(Sql.Save), Prepare(Sql.Remove));
    }

    private SqliteCommand Prepare(string sql)
    {
        var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        for (var i = 1; sql.Contains($"${i}"); i++) cmd.Parameters.Add(new SqliteParameter($"${i}", null));
        cmd.Prepare();
        return cmd;
    }

    private static Book ReadBook(SqliteDataReader r) =>
        new(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetInt32(4), r.GetInt32(5), r.GetString(6), r.GetBoolean(7));

    private T? One<T>(SqliteCommand cmd, string key, Func<SqliteDataReader, T> read) where T : class
    {
        lock (gate)
        {
            cmd.Parameters[0].Value = key;
            using var r = cmd.ExecuteReader();
            return r.Read() ? read(r) : null;
        }
    }

    public ValueTask<GenreRow?> Genre(string code) => new(One(genre, code, static r => new GenreRow(r.GetString(0), r.GetString(1), r.GetString(2))));

    public ValueTask<Book?> Book(string isbn) => new(One(book, isbn, ReadBook));

    public ValueTask<Review?> Review(string isbn) => new(One(review, isbn, static r => new Review(r.GetString(0), r.GetInt32(1), r.GetString(2))));

    public ValueTask<List<Book>> BooksIn(string code)
    {
        lock (gate)
        {
            booksIn.Parameters[0].Value = code;
            using var r = booksIn.ExecuteReader();
            var books = new List<Book>(20);
            while (r.Read()) books.Add(ReadBook(r));
            return new(books);
        }
    }

    public ValueTask SaveReview(string isbn, int rating, string body, long now)
    {
        lock (gate)
        {
            save.Parameters[0].Value = isbn;
            save.Parameters[1].Value = rating;
            save.Parameters[2].Value = body;
            save.Parameters[3].Value = now;
            save.ExecuteNonQuery();
        }
        return ValueTask.CompletedTask;
    }

    public ValueTask<bool> RemoveReview(string isbn)
    {
        lock (gate)
        {
            remove.Parameters[0].Value = isbn;
            return new(remove.ExecuteNonQuery() > 0);
        }
    }
}
#endif
