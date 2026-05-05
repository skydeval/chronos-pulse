FROM python:3.11-slim
RUN pip install --no-cache-dir requests==2.32.3
WORKDIR /app
COPY chronos_pulse.py .
# Run as non-root.
RUN useradd --create-home --shell /bin/false pulse && chown -R pulse:pulse /app
USER pulse
CMD ["python", "-u", "chronos_pulse.py"]
