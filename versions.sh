# The versions each database is measured on: --db postgres (default) or --db sqlite.
# name | dockerfile | build args | what it is
POSTGRES_VERSIONS=(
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
SQLITE_VERSIONS=(
	"sqlite-bun|bun|ENTRY=bun-sqlite.ts|Bun AOT: Bun.serve + bun:sqlite"
	"sqlite-bun-jit|bun|ENTRY=bun-sqlite.ts FLAGS=|Bun without --aot: Bun.serve + bun:sqlite"
	"sqlite-bun-portable|bun|ENTRY=portable-sqlite.ts|Bun AOT: node:http + node:sqlite"
	"sqlite-tsn|tsn|ENTRY=portable-sqlite.ts|tsn: node:http + node:sqlite"
	"sqlite-scriptc|scriptc|ENTRY=portable-sqlite.ts|scriptc: node:http + node:sqlite"
	"sqlite-go-nethttp|go|SERVER=nethttp TAGS=zombiezen|Go: net/http + zombiezen"
	"sqlite-go-fiber|go|SERVER=fiber TAGS=zombiezen|Go: Fiber + zombiezen"
	"sqlite-go-fiber-mattn|go|SERVER=fiber TAGS=mattn CGO=1|Go: Fiber + mattn (cgo)"
	"sqlite-rust-axum|rust|SERVER=axum DB=sqlite|Rust: axum + rusqlite"
	"sqlite-rust-ntex|rust|SERVER=ntex DB=sqlite|Rust: ntex + rusqlite"
)
