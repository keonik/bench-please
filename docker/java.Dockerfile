FROM maven:3.10.3-eclipse-temurin-25-noble AS jars
WORKDIR /src
COPY java/ ./
RUN A=$(uname -m | sed s/aarch64/aarch_64/) \
	&& mvn -q -B -Dnative=linux-$A package dependency:copy-dependencies -DincludeScope=runtime -DoutputDirectory=/jars && cp target/service.jar /jars/
ARG MAIN=Postgres
# Keep only the files this version and this machine load, so the size is honest.
RUN cd /jars && if [ "$MAIN" = Sqlite ]; then rm -f vertx-pg-client* vertx-sql-client* scram-* stringprep* saslprep*; \
	else rm -f sqlite-jdbc*; fi && ls /jars >/jars.txt

FROM eclipse-temurin:25-jdk-noble AS jre
RUN jlink --add-modules java.base,java.logging,java.management,java.naming,java.sql,jdk.unsupported --strip-debug --no-header-files --no-man-pages --compress zip-6 --output /jre
COPY --from=jars /jars.txt /jars.txt
RUN { /jre/bin/java --version; cat /jars.txt; } >/versions.txt

FROM jars AS count
COPY docker/installed.sh /
RUN sh /installed.sh /root/.m2/repository >/install-bytes

FROM scratch AS installed
COPY --from=count /install-bytes /

FROM debian:trixie-slim
COPY --from=jre /jre /service
COPY --from=jre /versions.txt /versions.txt
COPY --from=jars /jars /service/jars
ARG MAIN=Postgres
ARG FLAGS=
ENV MAIN=benchplease.$MAIN FLAGS=$FLAGS
USER 65532
# exec, so that Java is process 1 and its memory is what gets measured.
CMD ["/bin/sh", "-c", "exec /service/bin/java $FLAGS --enable-native-access=ALL-UNNAMED -cp '/service/jars/*' $MAIN"]
