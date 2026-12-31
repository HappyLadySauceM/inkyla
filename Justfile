# Generate API documentation.
# 生成 API 文档。
api:
    {{ api_docs_command }}

# Build the Linux executable used by the runtime image.
# 构建运行镜像使用的 Linux 二进制文件。
binary:
    {{ binary_build_command }}

# Build the local Docker image after compiling its executable.
# 先编译二进制文件，再构建本地 Docker 镜像。
build: image

# Format Go source files with gofmt.
# 使用 gofmt 格式化 Go 源文件。
fmt:
    go fmt ./...

# Show common development commands.
# 显示常用开发命令。
help:
    @just --list

# Package the prebuilt executable into a versioned local Docker image.
# 将预编译二进制打包为带版本号的本地 Docker 镜像。
image: binary
    cd web && pnpm install --frozen-lockfile --config.node-linker=hoisted && pnpm build
    node scripts/build/assemble.mjs "{{ image_version }}" --standalone
    docker build --platform=linux/{{ KC_TARGET_ARCH }} --build-arg BASE_IMAGE="{{ base_image }}" -t "{{ image }}:{{ image_version }}" .

# Load both Linux variants under one local tag using a containerd-backed builder.
# 使用支持 containerd 的构建器，将两种 Linux 架构装入同一本地标签。
multi:
    cd web && pnpm install --frozen-lockfile --config.node-linker=hoisted && pnpm build
    bash scripts/build/multi.sh "{{ image_version }}" "{{ image }}" "{{ base_image }}"

# Run the API server with the selected configuration file.
# 使用指定配置文件运行 API 服务。
run config="configs/config.yaml":
    go run ./cmd --config "{{ config }}"

# Run all Go tests.
# 运行全部 Go 测试。
test:
    go test ./...

# Tidy Go module dependencies.
# 整理 Go 模块依赖。
tidy:
    go mod tidy

# Generate API docs first, then run quality checks in order.
# 先生成 API 文档，再依次执行质量检查。
verify: api
    go run ./tools/migrationhash
    go mod tidy
    go vet ./...
    go test ./...
    go fmt ./...

# Run go vet on all Go packages.
# 对全部 Go 包执行 go vet。
vet:
    go vet ./...

api_docs_command := if os() == "windows" {
    "powershell -NoProfile -ExecutionPolicy Bypass -File ./scripts/api/swag.ps1"
} else {
    "bash ./scripts/api/swag.sh"
}

binary_build_command := if os() == "windows" {
    "powershell -NoProfile -ExecutionPolicy Bypass -File ./scripts/build/build-binary.ps1 -Version \"" + image_version + "\""
} else {
    "bash ./scripts/build/build-binary.sh \"" + image_version + "\""
}

export KC_TARGET_ARCH := env("KC_TARGET_ARCH", "amd64")
image := "inkyla"
image_version := `go run ./tools/imageversion`

base_image := env("BASE_IMAGE", "node:24-alpine")
