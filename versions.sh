# name | dockerfile | build args | what it is
VERSIONS=(
	"bun|bun|ENTRY=bun.ts|Bun AOT: Bun.serve + Bun.SQL"
	"bun-jit|bun|ENTRY=bun.ts FLAGS=|Bun without --aot: Bun.serve + Bun.SQL"
	"bun-portable|bun|ENTRY=portable.ts|Bun AOT: node:http + pg-wire.ts"
	"bun-postgresjs|bun|ENTRY=postgresjs.ts|Bun AOT: node:http + postgres (npm)"
	"tsn|tsn|ENTRY=postgresjs.ts|tsn: node:http + postgres (npm)"
	"tsn-portable|tsn|ENTRY=portable.ts|tsn: node:http + pg-wire.ts"
	"scriptc-portable|scriptc||scriptc: node:http + pg-wire.ts"
	"go-nethttp|go|SERVER=nethttp|Go: net/http + pgx"
	"go-fiber|go|SERVER=fiber|Go: Fiber + pgx"
	"rust-axum|rust|SERVER=axum|Rust: axum + tokio-postgres"
	"rust-ntex|rust|SERVER=ntex|Rust: ntex + tokio-postgres"
)
