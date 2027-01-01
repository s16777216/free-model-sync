FROM alpine:3.25

ARG PB_VERSION=0.40.6

RUN apk add --no-cache ca-certificates unzip wget

RUN mkdir -p /pb && cd /tmp && \
    base="https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}" && \
    case "$(uname -m)" in \
      x86_64|amd64) zip="pocketbase_${PB_VERSION}_linux_amd64.zip"; ;; \
      aarch64|arm64) zip="pocketbase_${PB_VERSION}_linux_arm64.zip"; ;; \
      armv7l|arm) zip="pocketbase_${PB_VERSION}_linux_armv7.zip"; ;; \
      *) zip="pocketbase_${PB_VERSION}_linux_amd64.zip"; ;; \
    esac && \
    wget -q "$base/$zip" "$base/checksums.txt" && \
    unzip -q $zip pocketbase -d /pb && \
    rm -f $zip checksums.txt

WORKDIR /pb

COPY pb_hooks /pb/pb_hooks
COPY pb_migrations /pb/pb_migrations

EXPOSE 8090

# 啟動前先執行 migration 與建立/更新供 Hono 使用的 superuser，並關閉 automigrate
CMD ["sh", "-c", "/pb/pocketbase migrate up && if [ -n \"$PB_SUPERUSER_EMAIL\" ] && [ -n \"$PB_SUPERUSER_PASSWORD\" ]; then /pb/pocketbase superuser upsert \"$PB_SUPERUSER_EMAIL\" \"$PB_SUPERUSER_PASSWORD\"; fi && exec /pb/pocketbase serve --automigrate=false --http=0.0.0.0:8090"]
