pragma journal_mode = wal;
create table genres (code text primary key, name text not null, section text not null);
create table books (
	isbn text primary key, title text not null, author text not null, genre_code text not null references genres,
	pages integer not null, price_cents integer not null, published text not null, in_stock integer not null
);
create table reviews (isbn text primary key references books, rating integer not null, body text not null, updated_at integer not null);

insert into genres values
	('SCI', 'Science fiction', 'fiction'), ('MYS', 'Mystery', 'fiction'), ('ROM', 'Romance', 'fiction'), ('FAN', 'Fantasy', 'fiction'),
	('HIS', 'History', 'nonfiction'), ('BIO', 'Biography', 'nonfiction'), ('COK', 'Cooking', 'nonfiction'), ('TRV', 'Travel', 'nonfiction'),
	('POE', 'Poetry', 'arts'), ('ART', 'Art & design', 'arts');

with recursive n(i) as (select 1 union all select i + 1 from n where i < 10000)
insert into books
select printf('978%010d', i),
	json_extract(json_array('The Quiet','A Borrowed','The Last','Our Second','The Paper','An Honest','The Copper','Every Small'), '$[' || (i % 8) || ']') || ' ' ||
	json_extract(json_array('Harbour','Orchard','Winter','Ledger','Compass','Garden','Railway','Café','Lantern','Island','Museum'), '$[' || (i % 11) || ']'),
	json_extract(json_array('Ada Finch','Noor Vale','Tomas Reed','Ines Crow','Wen Hart','Olu Marsh','Mira Stone'), '$[' || (i % 7) || ']'),
	json_extract(json_array('SCI','MYS','ROM','FAN','HIS','BIO','COK','TRV','POE','ART'), '$[' || (i % 10) || ']'),
	120 + (i * 37) % 700, 499 + (i * 53) % 4500,
	printf('%d-%02d-%02d', 1950 + i % 75, 1 + i % 12, 1 + i % 28),
	i % 9 <> 0
from n;

create index books_genre on books (genre_code, isbn);
analyze;
