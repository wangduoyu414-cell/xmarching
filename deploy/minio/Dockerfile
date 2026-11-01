# Local acceptance only. Upstream no longer provides public community images.
# RELEASE.2025-10-15T17-29-55Z, including the final published security fix.
FROM golang:1.24.8-bookworm AS build
ENV CGO_ENABLED=0 GOMAXPROCS=4
RUN go install -p 4 github.com/minio/minio@9e49d5e7a648f00e26f2246f4dc28e6b07f8c84a \
    && cp /go/pkg/mod/github.com/minio/minio@*/LICENSE /tmp/minio-LICENSE

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --uid 10001 --create-home minio && mkdir /data && chown minio:minio /data
COPY --from=build /go/bin/minio /usr/local/bin/minio
COPY --from=build /tmp/minio-LICENSE /usr/share/doc/minio/LICENSE
USER minio
EXPOSE 9000 9001
VOLUME ["/data"]
ENTRYPOINT ["minio"]
CMD ["server", "/data", "--console-address", ":9001"]
