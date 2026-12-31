'use client';

import { COMPANY_SETTINGS_FAILED, type CompanySettingsLoadStatus } from '../lib/companySettings';

/** B407: the words a screen shows when the company settings could not be read, so its defaults are not taken for them. */
export function CompanySettingsAlert({ status }: { status: CompanySettingsLoadStatus }) {
  if (status !== 'error') return null;
  return (
    <div className="msg err" role="alert" data-testid="company-settings-error">
      {COMPANY_SETTINGS_FAILED}
    </div>
  );
}
