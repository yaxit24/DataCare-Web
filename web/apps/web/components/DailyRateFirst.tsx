'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { get } from '../lib/api';
import {
  companyFlag,
  useCompanySettings,
  type CompanySettingValues,
} from '../lib/companySettings';
import { todayLocal } from '../lib/localDate';

const OPENED = 'datacare.company-opened';
const PARAM = 'opened';

/** Open Company finished: the main window that follows may ask for the day's rate. */
export const markCompanyOpened = () => sessionStorage.setItem(OPENED, 'Y');

/** Whether Daily Rate opened by itself; it closes after its save (MS_RATE.cs:2008-2012). */
export const openedForToday = () =>
  new URLSearchParams(window.location.search).get(PARAM) === 'today';

/**
 * B385: CO_SET.RATE_MAST_OPEN, with a blank read as 'Y' (MS_OPNCOMP.cs:773-776), as a company whose setting was cleared on
 * the Settings page has it.
 */
export const dailyRateOpensFirst = (settings: CompanySettingValues | null): boolean =>
  companyFlag(settings, 'RATE_MAST_OPEN', 'Y');

/**
 * With RATE_MAST_OPEN on, a company opened on a day without a rate at the location starts with Daily Rate
 * (MsDailyRateGen, MS_OPNCOMP.cs:1371-1382, MDI_FORM.cs:11350-11360). Once per opening, not on every visit of the main
 * window; a user who may not read Daily Rate stays on the main window.
 */
export function DailyRateFirst() {
  const settings = useCompanySettings();
  const router = useRouter();
  useEffect(() => {
    if (!settings || !sessionStorage.getItem(OPENED)) return;
    sessionStorage.removeItem(OPENED);
    if (!dailyRateOpensFirst(settings)) return;
    get<{ exists: boolean }>(`/daily-rate?date=${todayLocal()}`)
      .then((day) => {
        if (!day.exists) router.push(`/txn/daily-rate?${PARAM}=today`);
      })
      .catch(() => {});
  }, [settings, router]);
  return null;
}
