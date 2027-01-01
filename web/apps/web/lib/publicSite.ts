/** Read when a page is asked for, not when it is built: the same build serves one shop or many. */
export const manyShops = () => process.env.APP_MODE?.trim() === 'saas';
/** A new shop can be made on the page itself. Closed unless said otherwise, as on the server. */
export const signUpOpen = () => process.env.SIGNUP_MODE?.trim() === 'open';
