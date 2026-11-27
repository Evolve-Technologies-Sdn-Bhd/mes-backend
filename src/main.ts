import { join, extname } from 'node:path';
import { existsSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { json, urlencoded, Request, Response, NextFunction } from 'express';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Allow larger request bodies — downtime evidence photos are sent inline as
  // base64 data URLs, which exceed Express's default 100kb JSON limit.
  app.use(json({ limit: '15mb' }));
  app.use(urlencoded({ limit: '15mb', extended: true }));

  // Allow the Vue dev server (and other origins) to call the API directly.
  // In dev the frontend uses Vite's /api proxy, but enabling CORS keeps
  // direct calls working too.
  app.enableCors({ origin: true, credentials: true });

  // Every route lives under /api, matching the paths the frontend already
  // calls. This lets the built frontend be served from this same server with
  // no proxy and no per-environment base URL.
  app.setGlobalPrefix('api');

  // Swagger moved off 'api' — it would otherwise collide with the prefix.
  const config = new DocumentBuilder()
    .setTitle('MES API')
    .setDescription('Manufacturing Execution System API')
    .setVersion('1.0')
    .build();
  const documentFactory = () => SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, documentFactory);

  // Serve the built frontend when it exists, so `npm run start:prod` gives one
  // self-contained server on a single origin. Absent in dev (Vite serves it),
  // where this block simply does nothing.
  const clientDir =
    process.env.CLIENT_DIR ?? join(__dirname, '..', '..', '..', 'MES', 'dist');
  if (existsSync(join(clientDir, 'index.html'))) {
    app.useStaticAssets(clientDir);
    // SPA fallback so vue-router history URLs survive a refresh or deep link.
    // Registered before Nest mounts its router, hence the explicit skips.
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET') return next();
      if (req.path.startsWith('/api') || req.path.startsWith('/docs')) return next();
      if (extname(req.path)) return next(); // a real asset — let static handle/404 it
      res.sendFile(join(clientDir, 'index.html'));
    });
    console.log(`Serving frontend from ${clientDir}`);
  }

  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
