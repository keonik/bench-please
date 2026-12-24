create table genres (code text primary key, name text not null, section text not null);
create table books (
	isbn text primary key, title text not null, author text not null, genre_code text not null references genres,
	pages int not null, price_cents int not null, published text not null, in_stock boolean not null
);
create table reviews (isbn text primary key references books, rating int not null, body text not null, updated_at bigint not null);

insert into genres values
	('SCI', 'Science fiction', 'fiction'), ('MYS', 'Mystery', 'fiction'), ('ROM', 'Romance', 'fiction'), ('FAN', 'Fantasy', 'fiction'),
	('HIS', 'History', 'nonfiction'), ('BIO', 'Biography', 'nonfiction'), ('COK', 'Cooking', 'nonfiction'), ('TRV', 'Travel', 'nonfiction'),
	('POE', 'Poetry', 'arts'), ('ART', 'Art & design', 'arts');

insert into books
select '978' || lpad(i::text, 10, '0'),
	(array['The Quiet','A Borrowed','The Last','Our Second','The Paper','An Honest','The Copper','Every Small'])[1 + i % 8] || ' ' ||
	(array['Harbour','Orchard','Winter','Ledger','Compass','Garden','Railway','Café','Lantern','Island','Museum'])[1 + i % 11],
	(array['Ada Finch','Noor Vale','Tomas Reed','Ines Crow','Wen Hart','Olu Marsh','Mira Stone'])[1 + i % 7],
	(array['SCI','MYS','ROM','FAN','HIS','BIO','COK','TRV','POE','ART'])[1 + i % 10],
	120 + (i * 37) % 700, 499 + (i * 53) % 4500,
	(1950 + i % 75) || '-' || lpad((1 + i % 12)::text, 2, '0') || '-' || lpad((1 + i % 28)::text, 2, '0'),
	i % 9 <> 0
from generate_series(1, 10000) i;

create index books_genre on books (genre_code, isbn);
analyze;
