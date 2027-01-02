/**
 * What a shop may have its own way (S9): one row per difference in `shop_config`, each kind with one checked shape. The
 * screens that offer a choice name the boxes, columns and texts there are; here it is only the form of a row, so that nothing
 * unreadable is ever stored.
 */
export const SHOP_CONFIG_KINDS = [
  'field-rule',
  'own-field',
  'tag-pattern',
  'message',
  'report-view',
] as const;
export type ShopConfigKind = (typeof SHOP_CONFIG_KINDS)[number];

/** Key `<screen>/<box>` for everybody, or `<screen>/<box>@U` for users and `@A` for administrators. */
export interface FieldRule {
  required?: true;
  locked?: true;
  hidden?: true;
  default?: string;
  caption?: string;
}
export const OWN_FIELD_PLACES = ['party', 'item', 'tag', 'voucher', 'line'] as const;
export type OwnFieldPlace = (typeof OWN_FIELD_PLACES)[number];
export const OWN_FIELDS_MOST = 20;
/** Key `<place>/<name>`; the name is the property in the `custom` column and never changes. */
export interface OwnField {
  label: string;
  type: 'text' | 'number' | 'date' | 'list';
  choices?: string[];
  order: number;
  show: Array<'screen' | 'print' | 'report' | 'excel'>;
}
/** Key: the item group, or `*` for all. */
export interface TagPattern {
  prefix: string;
  digits: number;
}
/** Key: the message. Places for a value stand in braces: {party}. */
export interface MessageText {
  text: string;
}
/** Key `<report>/<name of the view>`. */
export interface ReportView {
  columns: string[];
  filters?: Record<string, string>;
  sort?: Array<{ column: string; down?: true }>;
}
export interface ShopConfigValues {
  'field-rule': FieldRule;
  'own-field': OwnField;
  'tag-pattern': TagPattern;
  message: MessageText;
  'report-view': ReportView;
}

type Check = (value: unknown) => boolean;
const text =
  (most: number, least = 1): Check =>
  (v) =>
    typeof v === 'string' &&
    v.length >= least &&
    v.length <= most &&
    ![...v].some((c) => c < ' ' && c !== '\n');
const isTrue: Check = (v) => v === true;
const whole =
  (from: number, to: number): Check =>
  (v) =>
    Number.isInteger(v) && Number(v) >= from && Number(v) <= to;
const oneOf =
  (...choices: readonly string[]): Check =>
  (v) =>
    choices.includes(v as string);
const list =
  (each: Check, most: number, least = 1): Check =>
  (v) =>
    Array.isArray(v) &&
    v.length >= least &&
    v.length <= most &&
    v.every(each) &&
    new Set(v.map((x) => JSON.stringify(x))).size === v.length;
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const map =
  (each: Check, most: number): Check =>
  (v) =>
    isObject(v) &&
    Object.keys(v).length <= most &&
    Object.entries(v).every(([key, value]) => text(60)(key) && each(value));
const shape =
  (needed: Record<string, Check>, more: Record<string, Check> = {}): Check =>
  (v) =>
    isObject(v) &&
    Object.keys(needed).every((key) => key in v) &&
    Object.entries(v).every(([key, value]) => {
      const check = Object.hasOwn(needed, key)
        ? needed[key]
        : Object.hasOwn(more, key)
          ? more[key]
          : undefined;
      return check?.(value) ?? false;
    });

const COLUMN = text(60);
const SHAPES: Record<ShopConfigKind, { key: RegExp; value: Check }> = {
  'field-rule': {
    key: /^[a-z0-9-]{1,40}\/[A-Za-z0-9_.-]{1,40}(@[AU])?$/,
    value: (v) =>
      shape(
        {},
        {
          required: isTrue,
          locked: isTrue,
          hidden: isTrue,
          default: text(200, 0),
          caption: text(40),
        },
      )(v) && Object.keys(v as object).length > 0,
  },
  'own-field': {
    key: new RegExp(`^(${OWN_FIELD_PLACES.join('|')})/[a-z][a-z0-9_]{0,29}$`),
    value: (v) =>
      shape(
        {
          label: text(40),
          type: oneOf('text', 'number', 'date', 'list'),
          order: whole(0, 999),
          show: list(oneOf('screen', 'print', 'report', 'excel'), 4, 0),
        },
        { choices: list(text(40), 100) },
      )(v) && ((v as OwnField).type === 'list') === ((v as OwnField).choices !== undefined),
  },
  'tag-pattern': {
    key: /^(\*|[A-Z0-9]{1,5})$/,
    value: shape({
      prefix: (v) => /^[A-Z0-9-]{0,6}$/.test(String(v)) && typeof v === 'string',
      digits: whole(3, 9),
    }),
  },
  message: { key: /^[a-z0-9-]{1,40}$/, value: shape({ text: text(1000) }) },
  'report-view': {
    key: /^[a-z0-9-]{1,40}\/[^/\p{C}]{1,40}$/u,
    value: shape(
      { columns: list(COLUMN, 100) },
      {
        filters: map(text(100, 0), 50),
        sort: list(shape({ column: COLUMN }, { down: isTrue }), 5),
      },
    ),
  },
};

/** What is wrong with a row, or null. A kind that is not known has no shape and is refused. */
export function shopConfigProblem(kind: string, key: string, value: unknown): string | null {
  const known = SHOP_CONFIG_KINDS.find((k) => k === kind);
  if (!known) return 'This kind of setting is not known.';
  if (!SHAPES[known].key.test(key)) return 'The name of this setting is not valid.';
  if (!SHAPES[known].value(value)) return 'This setting is not complete or not valid.';
  return null;
}

/** The values of a shop's own fields on one party, item, tag, voucher or line, by the name of the field. */
export type OwnValues = Record<string, string | number>;

/** What is wrong with a value typed into an own field, or null. An empty one is always right. */
export function ownValueProblem(field: OwnField, value: unknown): string | null {
  if (value === '' || value === null) return null;
  const fits = {
    text: text(200)(value),
    number: typeof value === 'number' && Number.isFinite(value),
    date:
      typeof value === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      new Date(`${value}T00:00:00Z`).toJSON()?.slice(0, 10) === value,
    list: field.choices?.includes(value as string) ?? false,
  }[field.type];
  return fits ? null : `${field.label} is not valid.`;
}
