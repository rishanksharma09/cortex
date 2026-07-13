FROM node:20-alpine AS builder

WORKDIR /app

# Install dependencies
COPY package*.json ./
COPY prisma ./prisma/
RUN npm ci

# Generate Prisma client
RUN npx prisma generate

# Copy source code
COPY tsconfig.json ./
COPY src/ ./src/

# Build TypeScript code
RUN npm run build

# Production stage
FROM node:20-alpine

WORKDIR /app

# Copy package files and install only production dependencies
COPY package*.json ./
COPY prisma ./prisma/
RUN npm ci --only=production
RUN npx prisma generate

# Copy built artifacts from the builder stage
COPY --from=builder /app/dist ./dist

# Set env to production
ENV NODE_ENV=production
ENV PORT=8001
ENV GRPC_PORT=9001

EXPOSE 8001 9001

CMD ["node", "dist/server.js"]
