import { HttpException } from '@nestjs/common';

/** A sign-in code that did not go out. The message is for the customer; details belong in the log. */
export class CodeNotSent extends HttpException {
  constructor(
    status: number,
    code: string,
    message: string,
    /** Whether it uses up the limits: true if it may have arrived, or if asking again at once would not help. */
    readonly counts: boolean,
  ) {
    super({ code, message }, status);
  }
}
