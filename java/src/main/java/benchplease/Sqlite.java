package benchplease;

import java.sql.SQLException;

final class Sqlite {
	private Sqlite() {}

	public static void main(String[] args) throws SQLException {
		Server.serve(Server.vertx(), new SqliteStore(Server.env("SQLITE_FILE", "/data/shop.db")));
	}
}
