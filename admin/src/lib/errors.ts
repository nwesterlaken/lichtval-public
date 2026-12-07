/** An error with a message meant for the editor and an HTTP status. */
export class AdminError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
