FROM maven:3.10.3-eclipse-temurin-25-noble AS jars
WORKDIR /src
COPY java/ ./
RUN A=$(uname -m | sed s/aarch64/aarch_64/) \
	&& mvn -q -B -Dnative=linux-$A package dependency:copy-dependencies -DincludeScope=runtime -DoutputDirectory=/jars && cp target/service.jar /jars/

FROM debian:trixie-slim AS toolchain
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl gcc libc6-dev zlib1g-dev && rm -rf /var/lib/apt/lists/*
ARG GRAALVM_VERSION=25.0.4
RUN F="graalvm-jdk-${GRAALVM_VERSION}_linux-$(uname -m | sed s/x86_64/x64/)_bin.tar.gz" && U=https://download.oracle.com/graalvm/25/archive \
	&& curl -fsSLO --retry 5 -C - "$U/$F" && echo "$(curl -fsSL "$U/$F.sha256")  $F" | sha256sum -c - && mkdir /graalvm && tar -xzf "$F" -C /graalvm --strip-components 1 && rm "$F"

FROM toolchain AS build
WORKDIR /build
COPY --from=jars /jars /jars
COPY java/*.gz ./
RUN gunzip *.gz
ARG MAIN=Postgres
ARG FLAGS=-O3
RUN mkdir /service && /graalvm/bin/native-image --no-fallback --enable-native-access=ALL-UNNAMED --initialize-at-run-time=io.netty.internal.tcnative,io.netty.handler.ssl $FLAGS -cp '/jars/*' benchplease.$MAIN -o /service/service && rm -f /service/*.txt \
	&& { /graalvm/bin/native-image --version; ls /jars; } >/versions.txt

FROM jars AS count
COPY docker/installed.sh /
RUN sh /installed.sh /root/.m2/repository >/install-bytes

FROM scratch AS installed
COPY --from=count /install-bytes /

FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends zlib1g && rm -rf /var/lib/apt/lists/*
COPY --from=build /service /service
COPY --from=build /versions.txt /versions.txt
USER 65532
CMD ["/service/service"]
