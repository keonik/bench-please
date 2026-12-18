# Shared by bench.sh and tries.sh: where things run, building, starting and loading a service.
set -euo pipefail
. ./versions.sh

APP_HOST=${APP_HOST:-} DB_HOST=${DB_HOST:-} LOAD_HOST=${LOAD_HOST:-}
MEM=${MEM:-512m} CONNS=${CONNS:-64} POOL=${POOL:-10} WARMUP=${WARMUP:-15}
APP_PORT=${APP_PORT:-8080} DB_PORT=${DB_PORT:-5432}
NET=bp-bench OHA=ghcr.io/hatoo/oha:1.17.0
if [ -n "$APP_HOST$DB_HOST$LOAD_HOST" ]; then
	: "${APP_HOST:?set it to the SSH destination of the server that runs the service}" "${LOAD_HOST:?set it to the SSH destination of the load generator}"
	: "${APP_IP:?set it to the private address of APP_HOST}"
	[ "$db" = sqlite ] || : "${DB_HOST:?set it to the SSH destination of the database server}" "${DB_IP:?set it to the private address of DB_HOST}"
	APP_CPU=${APP_CPU:-1} DB_CPUS=${DB_CPUS:-} LOAD_CPUS=${LOAD_CPUS:-}
	DB=postgres://postgres@${DB_IP:-none}:$DB_PORT/postgres
	db_net=(--network host) load_net=(--network host) db_listen=(-c "listen_addresses=127.0.0.1,${DB_IP:-}" -c "port=$DB_PORT")
	host_load() { ssh "$APP_HOST" uptime; }
	use() { # slot number: several services can be up at once
		APP=bp-app-$1 PORT=$((APP_PORT + $1))
		URL=http://$APP_IP:$PORT app_net=(--network host)
	}
	ask() { ssh "$LOAD_HOST" curl -sf -m2 "$URL$1"; }
else
	APP_CPU=${APP_CPU:-0} DB_CPUS=${DB_CPUS:-1-2} LOAD_CPUS=${LOAD_CPUS:-3}
	DB_PORT=5432 DB=postgres://postgres@db:5432/postgres
	db_net=(--network $NET --network-alias db) load_net=(--network $NET) db_listen=()
	host_load() { uptime; }
	use() { # slot number: several services can be up at once
		APP=bp-app-$1 PORT=8080 HOST_PORT=$((18210 + $1))
		URL=http://$APP:8080 app_net=(--network $NET -p "127.0.0.1:$HOST_PORT:8080")
	}
	ask() { curl -sf -m2 "localhost:$HOST_PORT$1"; }
fi
on_app() { docker ${APP_HOST:+-H "ssh://$APP_HOST"} "$@"; }
on_db() { docker ${DB_HOST:+-H "ssh://$DB_HOST"} "$@"; }
on_load() { docker ${LOAD_HOST:+-H "ssh://$LOAD_HOST"} "$@"; }

sql() { on_db exec -i bp-db psql -q -p "$DB_PORT" -U postgres "$@"; } # over the container's own socket, so it can't reach another Postgres
arch() { on_app info -f '{{.Architecture}}' | sed s/aarch64/arm64/; }

build() { # image name, dockerfile, build args
	local x a=()
	for x in $3; do a+=(--build-arg "${x//+/ }"); done
	echo "building $1"
	on_app build -q -f "docker/$2.Dockerfile" ${BUN_IMAGE:+--build-arg BUN_IMAGE="$BUN_IMAGE"} ${a[@]+"${a[@]}"} -t "bp:$1" . >/dev/null
}

cleanup() {
	local slot
	for slot in $(on_app ps -aq --filter name=^bp-app-); do on_app rm -f "$slot" >/dev/null; done
	for slot in $(on_app volume ls -q --filter name=^bp-data-); do on_app volume rm "$slot" >/dev/null; done
	if [ "$db" = postgres ]; then on_db rm -f bp-db >/dev/null 2>&1 || true; fi
	if [ -z "$APP_HOST" ]; then docker network rm $NET >/dev/null 2>&1 || true; fi
}
start_database() {
	trap cleanup EXIT
	cleanup
	if [ -z "$APP_HOST" ]; then docker network create $NET >/dev/null; fi
	if [ "$db" = postgres ]; then
		on_db run -d --name bp-db "${db_net[@]}" ${DB_CPUS:+--cpuset-cpus "$DB_CPUS"} -e POSTGRES_HOST_AUTH_METHOD=trust postgres:19-alpine \
			-c shared_buffers=256MB -c max_connections=500 ${db_listen[@]+"${db_listen[@]}"} >/dev/null
		for _ in $(seq 60); do on_db exec bp-db pg_isready -h 127.0.0.1 -p "$DB_PORT" -q 2>/dev/null && break; sleep 0.5; done
		[ "$(on_db inspect -f '{{.State.Running}}' bp-db)" = true ] || { echo "Postgres did not start"; on_db logs bp-db 2>&1 | tail -5; exit 1; }
		sql -v ON_ERROR_STOP=1 <db/postgres.sql
	else
		on_app build -q -f docker/sqlite-seed.Dockerfile -t bp:sqlite-seed . >/dev/null
	fi
}

start() { # image name, env, in the slot chosen by use
	local x e=() data=bp-data-${APP#bp-app-}
	on_app rm -f "$APP" >/dev/null 2>&1 || true
	if [ "$db" = sqlite ]; then on_app volume rm "$data" >/dev/null 2>&1 || true; on_app run --rm -v "$data:/data" bp:sqlite-seed; fi
	for x in $2; do e+=(-e "$x"); done
	on_app run -d --name "$APP" "${app_net[@]}" --cpuset-cpus "$APP_CPU" --cpus 1 --memory "$MEM" -v "$data:/data" \
		-e DATABASE_URL=$DB -e POOL="$POOL" -e PORT="$PORT" -e GOMAXPROCS=1 ${e[@]+"${e[@]}"} "bp:$1" >/dev/null
	for _ in $(seq 100); do ask /health >/dev/null && break; sleep 0.1; done
	ask /books/9780000000001 >/dev/null || { echo "$1 is not healthy"; on_app logs "$APP" | tail; exit 1; }
}

usage() { awk '/^usage_usec/ {print $2}'; }
app_cpu() { on_app exec "$APP" cat /sys/fs/cgroup/cpu.stat | usage; }
db_cpu() { if [ "$db" = postgres ]; then on_db exec bp-db cat /sys/fs/cgroup/cpu.stat | usage; else echo 0; fi; }
# Busy time of the whole load-generator machine, in µs, from /proc/stat (user, nice, system, irq, softirq; steal left out). Only the load
# generator runs there, so this is its CPU plus a little for Docker. It is 0 when everything runs on one machine.
load_cpu() { if [ -n "$LOAD_HOST" ]; then ssh "$LOAD_HOST" "awk '/^cpu / {print (\$2 + \$3 + \$4 + \$7 + \$8) * 10000}' /proc/stat"; else echo 0; fi; }
mem() { on_app exec "$APP" cat /proc/1/status | awk '/^VmRSS/ {print $2 * 1024}'; }

ISBN='978000000[0-9]{4}'
send_load() { on_load run --rm "${load_net[@]}" ${LOAD_CPUS:+--cpuset-cpus "$LOAD_CPUS"} $OHA --no-tui --output-format json -c "$CONNS" "$@"; }
every_route() { # run $1 for each route
	"$1" health "$URL/health"
	"$1" book --rand-regex-url "$URL/books/$ISBN"
	"$1" list --rand-regex-url "$URL/genre/(SCI|MYS|ROM|FAN|HIS|BIO|COK|TRV|POE|ART)/books"
	"$1" write -m PUT -T application/json -d '{"rating":4,"body":"A quiet book that stays with you long after the last page."}' --rand-regex-url "$URL/reviews/$ISBN"
}
warm() { shift; send_load -z "${WARMUP}s" "$@" >/dev/null; }
