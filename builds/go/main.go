package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log"
	"os"

	"github.com/gofiber/fiber/v3"
	"github.com/valyala/fasthttp"

	"bookshop/api"
)

func main() {
	store, err := openStore(context.Background())
	if err != nil {
		log.Fatal(err)
	}
	app := newApp(api.Service{Store: store})
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	log.Fatal(app.Listen("0.0.0.0:"+port, fiber.ListenConfig{DisableStartupMessage: true}))
}

func newApp(service api.Service) *fiber.App {
	app := fiber.New(fiber.Config{
		CaseSensitive:                true,
		StrictRouting:                true,
		DisablePreParseMultipartForm: true,
		DisableFlashMessages:         true,
		ErrorHandler:                 handleError,
	})

	app.Get("/health", func(c fiber.Ctx) error {
		return write(c, service.Health())
	})
	app.Get("/genre/:code", func(c fiber.Ctx) error {
		return respond(c)(service.Genre(c.Context(), c.Params("code")))
	})
	app.Get("/genre/:code/books", func(c fiber.Ctx) error {
		return respond(c)(service.GenreBooks(c.Context(), c.Params("code")))
	})
	app.Get("/books/:isbn", func(c fiber.Ctx) error {
		return respond(c)(service.Book(c.Context(), c.Params("isbn")))
	})
	app.Get("/reviews/:isbn", func(c fiber.Ctx) error {
		return respond(c)(service.Review(c.Context(), c.Params("isbn")))
	})
	app.Put("/reviews/:isbn", func(c fiber.Ctx) error {
		return respond(c)(service.SaveReview(c.Context(), c.Params("isbn"), c.BodyRaw()))
	})
	app.Delete("/reviews/:isbn", func(c fiber.Ctx) error {
		return respond(c)(service.RemoveReview(c.Context(), c.Params("isbn")))
	})
	app.Use(func(c fiber.Ctx) error {
		return write(c, api.NotFound)
	})

	answerUnknownMethodsAsNotFound(app.Server())
	return app
}

func answerUnknownMethodsAsNotFound(server *fasthttp.Server) {
	route := server.Handler
	notFound, err := encode(api.NotFound.Body)
	if err != nil {
		log.Fatal(err)
	}
	server.Handler = func(ctx *fasthttp.RequestCtx) {
		route(ctx)
		if ctx.Response.StatusCode() == fasthttp.StatusNotImplemented {
			ctx.Response.SetStatusCode(api.NotFound.Status)
			ctx.Response.Header.SetContentType(fiber.MIMEApplicationJSON)
			ctx.Response.SetBody(notFound)
		}
	}
}

func respond(c fiber.Ctx) func(api.Reply, error) error {
	return func(reply api.Reply, err error) error {
		if err != nil {
			return err
		}
		return write(c, reply)
	}
}

func encode(body any) ([]byte, error) {
	var buffer bytes.Buffer
	encoder := json.NewEncoder(&buffer)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(body); err != nil {
		return nil, err
	}
	return bytes.TrimSuffix(buffer.Bytes(), []byte("\n")), nil
}

func write(c fiber.Ctx, reply api.Reply) error {
	body, err := encode(reply.Body)
	if err != nil {
		return err
	}
	c.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	return c.Status(reply.Status).Send(body)
}

func handleError(c fiber.Ctx, err error) error {
	var refused *fiber.Error
	if !errors.As(err, &refused) {
		log.Print(err)
		return write(c, api.InternalError)
	}
	if refused.Code == fiber.StatusNotFound || refused.Code == fiber.StatusMethodNotAllowed {
		return write(c, api.NotFound)
	}
	return write(c, api.Reply{Status: refused.Code, Body: api.InternalError.Body})
}
