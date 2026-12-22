FROM node:22-alpine AS build

WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM nginx:alpine
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /web/dist /usr/share/nginx/html

# Only substitute the two app-specific values; preserve Nginx variables such as $host.
ENV NGINX_ENVSUBST_FILTER="^(API_UPSTREAM|PORT)$" \
    API_UPSTREAM=api:8080 \
    PORT=80

EXPOSE 80
