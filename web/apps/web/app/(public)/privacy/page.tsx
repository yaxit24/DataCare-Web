import { APP_NAME } from '@datacare/core';
import { LegalPage } from '../LegalPage';

export const metadata = { title: `Privacy, ${APP_NAME}`, robots: { index: false } };

export default function Privacy() {
  return (
    <LegalPage
      title="Privacy"
      parts={[
        [
          'What we keep',
          'About you: the name of your shop, your user name, and the contact details you give when you create the shop. Passwords are kept only in a form that cannot be turned back into the password.',
          'About your business: everything you enter, such as bills, stock, parties and accounts. This includes details of your own customers and suppliers.',
          'About use: the time and network address of sign-ins and a record of changes, so that misuse can be found.',
        ],
        [
          'Whose data it is',
          'What you enter belongs to your shop. You decide what you record about your customers, and you are responsible to them for it. We keep it for you and use it only to run the service.',
        ],
        [
          'Who can see it',
          'The users you create, within the rights you give them. Other shops cannot see it. We do not sell it and do not use it for advertising.',
          'The companies that run our servers keep it for us: [names and country of the hosting companies].',
        ],
        [
          'How long we keep it',
          'As long as your shop exists with us. After you close it we delete it within [number] days, except what the law tells us to keep. You can download a backup before that.',
        ],
        [
          'Cookies',
          'We use only the cookies that keep you signed in. There are no advertising or tracking cookies.',
        ],
        [
          'Your rights',
          'You can ask what we keep about you, and have it corrected or deleted. Complaints go to [name of the grievance officer].',
        ],
      ]}
    />
  );
}
