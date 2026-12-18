package benchplease;

final class Postgres {
	private Postgres() {}

	public static void main(String[] args) {
		var vertx = Server.vertx();
		Server.serve(vertx, new PostgresStore(vertx, Server.env("DATABASE_URL", ""), Integer.parseInt(Server.env("POOL", "10"))));
	}
}
