package main

import (
	"log"

	"benchplease/api"

	"github.com/gofiber/fiber/v3"
)

func send(c fiber.Ctx, r api.Reply) error {
	c.Response().Header.SetContentType("application/json")
	c.Response().SetStatusCode(r.Status)
	c.Response().SetBodyRaw(r.JSON)
	return nil
}

func main() {
	a := api.Open()
	app := fiber.New(fiber.Config{CaseSensitive: true})
	app.Get("/health", func(c fiber.Ctx) error { return send(c, api.Health) })
	app.Get("/genre/:code", func(c fiber.Ctx) error { return send(c, a.Genre(c.Context(), c.Params("code"))) })
	app.Get("/genre/:code/books", func(c fiber.Ctx) error { return send(c, a.BooksIn(c.Context(), c.Params("code"))) })
	app.Get("/books/:isbn", func(c fiber.Ctx) error { return send(c, a.Book(c.Context(), c.Params("isbn"))) })
	app.Get("/reviews/:isbn", func(c fiber.Ctx) error { return send(c, a.Review(c.Context(), c.Params("isbn"))) })
	app.Put("/reviews/:isbn", func(c fiber.Ctx) error { return send(c, a.SaveReview(c.Context(), c.Params("isbn"), c.Body())) })
	app.Delete("/reviews/:isbn", func(c fiber.Ctx) error { return send(c, a.RemoveReview(c.Context(), c.Params("isbn"))) })
	app.Use(func(c fiber.Ctx) error { return send(c, api.NotFound) })
	log.Fatal(app.Listen(api.Addr(), fiber.ListenConfig{DisableStartupMessage: true}))
}
