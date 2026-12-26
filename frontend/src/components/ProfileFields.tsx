import React from 'react';
import { SelectField } from '../ui/Form';
import type { IconName } from '../ui/Basics';
import { EDUCATION } from '../content/forms';
import { PLACES_CREDIT, searchPlaces } from '../content/location';
import { searchOccupations } from '../content/occupations';

type FieldPalette = React.ComponentProps<typeof SelectField>['palette'];
type Common = { label?: string; value: string; onChange: (v: string) => void; required?: boolean; error?: string | null; palette?: FieldPalette; icon?: IconName; placeholder?: string };

/** City or town: searches every town in India and cities abroad; a town not listed can be typed. */
export function LocationField({ label = 'Location', value, onChange, required, error, palette, icon = 'location-outline', placeholder = 'Search your city or town' }: Common) {
  return (
    <SelectField label={label} value={value} options={[]} onChange={onChange} required={required} error={error} palette={palette} icon={icon} placeholder={placeholder}
      title="Where do you live?" search={(q) => searchPlaces(q)} searchPlaceholder="Type your city or town"
      allowCustom customLabel="My town is not listed: type it" customPlaceholder="Town, State (or City, Country)" customMaxLength={80}
      footnote={PLACES_CREDIT} />
  );
}

/** Occupation: grouped list with search; anything not listed can be typed. */
export function OccupationField({ label = 'Occupation', value, onChange, required, error, palette, icon = 'briefcase-outline', placeholder = 'Select your occupation' }: Common) {
  return (
    <SelectField label={label} value={value} options={[]} onChange={onChange} required={required} error={error} palette={palette} icon={icon} placeholder={placeholder}
      title="Occupation" search={(q) => ({ options: searchOccupations(q) })} searchPlaceholder="Search, for example CEO, doctor, teacher"
      allowCustom customLabel="Not listed: type your occupation" customPlaceholder="Your occupation" customMaxLength={100} />
  );
}

/** Highest education, with search; anything not listed can be typed. */
export function EducationField({ label = 'Education', value, onChange, required, error, palette, icon = 'school-outline', placeholder = 'Select your education' }: Common) {
  return (
    <SelectField label={label} value={value} options={EDUCATION} onChange={onChange} required={required} error={error} palette={palette} icon={icon} placeholder={placeholder}
      title="Highest education" searchable searchPlaceholder="Search, for example B.Tech, MBA, MBBS"
      allowCustom customLabel="Not listed: type your education" customPlaceholder="Your highest education" customMaxLength={100} />
  );
}
