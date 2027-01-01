/** A refusal with the desktop's text. `field` names the box the cursor returns to. */
export class UserMasterValidationError extends Error {
  constructor(
    message: string,
    public field: 'loginName' | 'oldPassword' | 'newPassword' | 'confirmPassword' | 'userType',
    public statusCode = 400,
  ) {
    super(message);
    this.name = 'UserMasterValidationError';
  }
}

export class UserMasterNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UserMasterNotFoundError';
  }
}
