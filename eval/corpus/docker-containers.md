# Docker Containers vs Virtual Machines

A Docker container packages an application with its dependencies into a
single image, but unlike a virtual machine it shares the host operating
system's kernel instead of virtualizing an entire guest OS. That makes
containers start in milliseconds and use a fraction of the memory a VM needs.

Images are built in layers, where each instruction in a Dockerfile adds a
new read-only layer on top of the previous one. Layers are cached and
shared across images, so rebuilding an image after a small code change only
rebuilds the layers below the change, which keeps builds fast. A running
container adds one writable layer on top of the image's read-only layers.
