FROM node:22-slim AS frontend-build
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm install
COPY frontend ./
COPY backend /app/backend
RUN npm run build

FROM python:3.11-slim
WORKDIR /app
COPY backend/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY --from=frontend-build /app/backend /app/backend
COPY --from=frontend-build /app/frontend/dist /app/frontend/dist
WORKDIR /app/backend
ENV PYTHONPATH=/app/backend
EXPOSE 8000
CMD ["uvicorn", "vaaniflow.main:app", "--host", "0.0.0.0", "--port", "8000"]
