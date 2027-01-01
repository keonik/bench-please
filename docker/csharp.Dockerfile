FROM mcr.microsoft.com/dotnet/sdk:11.0-aot AS build
ENV DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
WORKDIR /src
COPY csharp/ ./
ARG DB=postgres
ARG AOT=true
ARG PUBLISH=
RUN dotnet publish -c Release --use-current-runtime -p:Db=$DB -p:Aot=$AOT $PUBLISH -o /service \
	&& { echo "sdk $(dotnet --version)"; ls /usr/share/dotnet/shared/Microsoft.NETCore.App | sed 's/^/runtime /'; grep -oE '"[A-Za-z0-9._-]+/[0-9][^"]*": *\{' obj/project.assets.json | cut -d'"' -f2 | sort -u; } >/versions.txt

FROM build AS count
COPY docker/installed.sh /
RUN sh /installed.sh /root/.nuget/packages ! -name '*.nupkg' >/install-bytes

FROM scratch AS installed
COPY --from=count /install-bytes /

FROM mcr.microsoft.com/dotnet/runtime-deps:11.0
ENV DOTNET_SYSTEM_NET_SOCKETS_INLINE_COMPLETIONS=1
COPY --from=build /service /service
COPY --from=build /versions.txt /versions.txt
USER 65532
CMD ["/service/service"]
