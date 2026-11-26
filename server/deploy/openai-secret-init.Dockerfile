# Separate operator build, NOT provisioning/activation. Minimal build context:
# this Dockerfile + the reviewed public openai-secret-init.py ONLY. No env files,
# key, private directory, secret build args/mounts or application sources.
# Supply an explicitly approved digest-pinned Python base as PYTHON_BASE.
# Review/qualify the resulting image, then pass its exact local sha256 image ID
# to openai-secret-provision.py --image. A Python BASE image ID is not accepted.
ARG PYTHON_BASE
FROM ${PYTHON_BASE}
# Keep local image-ID builds usable without BuildKit registry resolution.
USER 0:0
COPY --chown=0:0 openai-secret-init.py /opt/openai-secret-init.py
RUN chmod 0444 /opt/openai-secret-init.py
LABEL org.diplom.openai-secret.initializer="v1"
WORKDIR /
HEALTHCHECK NONE
ENTRYPOINT ["/usr/local/bin/python3", "-I", "-S", "-B", "/opt/openai-secret-init.py"]
CMD ["--initialize"]
