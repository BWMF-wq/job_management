import 'reflect-metadata'
import { ValidationPipe } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'

async function bootstrap() {
  const app = await NestFactory.create(AppModule)
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }))

  const config = app.get(ConfigService)
  const port = config.get<number>('port') ?? 3000
  await app.listen(port, '127.0.0.1')
  console.log(`API listening on http://127.0.0.1:${port}`)
}

void bootstrap()
