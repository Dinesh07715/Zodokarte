import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class FieldError {
  @ApiProperty({ example: 'guestCount' }) field!: string;
  @ApiProperty({ type: [String] }) messages!: string[];
}

export class ErrorBody {
  @ApiProperty({ example: 'VALIDATION_FAILED', description: 'Stable identifier for clients to branch on' }) code!: string;
  @ApiProperty() message!: string;
  @ApiPropertyOptional({ type: [FieldError] }) details?: FieldError[];
  @ApiProperty({ description: 'Quote this when reporting a problem' }) requestId!: string;
}

/** The body of every non-2xx response. */
export class ErrorResponse {
  @ApiProperty({ type: ErrorBody }) error!: ErrorBody;
}
