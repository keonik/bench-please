FROM mcr.microsoft.com/dotnet/sdk:11.0-aot AS build
ENV DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
WORKDIR /src
COPY csharp/ ./
ARG DB=postgres
ARG AOT=true
ARG PUBLISH=
RUN --mount=type=cache,target=/root/.nuget/packages dotnet publish -c Release --use-current-runtime -p:Db=$DB -p:Aot=$AOT $PUBLISH -o /service

FROM mcr.microsoft.com/dotnet/runtime-deps:11.0
ENV DOTNET_SYSTEM_NET_SOCKETS_INLINE_COMPLETIONS=1
COPY --from=build /service /service
USER 65532
CMD ["/service/service"]
