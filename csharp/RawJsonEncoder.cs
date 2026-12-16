using System.Buffers;
using System.Text.Encodings.Web;

namespace BenchPlease;

// Escapes only what JSON requires, as JSON.stringify does. The built-in "relaxed" encoder also escapes emoji.
public sealed unsafe class RawJsonEncoder : JavaScriptEncoder
{
    private const string Controls = "\0\u0001\u0002\u0003\u0004\u0005\u0006\u0007\b\t\n\u000b\f\r\u000e\u000f\u0010\u0011\u0012\u0013\u0014\u0015\u0016\u0017\u0018\u0019\u001a\u001b\u001c\u001d\u001e\u001f";
    private static readonly SearchValues<char> Chars = SearchValues.Create(Controls + "\"\\");
    private static readonly SearchValues<byte> Bytes = SearchValues.Create(System.Text.Encoding.ASCII.GetBytes(Controls + "\"\\"));

    public override int MaxOutputCharactersPerInputCharacter => 6;

    public override bool WillEncode(int scalar) => scalar is < 0x20 or '"' or '\\';

    public override int FindFirstCharacterToEncode(char* text, int length) => new ReadOnlySpan<char>(text, length).IndexOfAny(Chars);

    public override int FindFirstCharacterToEncodeUtf8(ReadOnlySpan<byte> text) => text.IndexOfAny(Bytes);

    public override bool TryEncodeUnicodeScalar(int scalar, char* buffer, int length, out int written)
    {
        var output = new Span<char>(buffer, length);
        if (!WillEncode(scalar)) return new System.Text.Rune(scalar).TryEncodeToUtf16(output, out written);
        ReadOnlySpan<char> escaped = scalar switch
        {
            '"' => "\\\"",
            '\\' => "\\\\",
            '\b' => "\\b",
            '\f' => "\\f",
            '\n' => "\\n",
            '\r' => "\\r",
            '\t' => "\\t",
            _ => $"\\u{scalar:x4}",
        };
        written = escaped.TryCopyTo(output) ? escaped.Length : 0;
        return written > 0;
    }
}
