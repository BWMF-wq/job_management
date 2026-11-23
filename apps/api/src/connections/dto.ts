import { IsEnum, IsString, MinLength } from 'class-validator'
import type { PlatformCode } from '@deadline/contracts'

export const PLATFORM_CODES: readonly PlatformCode[] = ['chaoxing', 'icourse163', 'educoder']

export class CreateConnectionDto {
  @IsEnum(PLATFORM_CODES)
  platform!: PlatformCode

  @IsString()
  @MinLength(1)
  credential!: string
}

export class UpdateConnectionDto {
  @IsString()
  @MinLength(1)
  credential!: string
}
