import Root, { fieldVariants, type FieldOrientation } from './field.svelte';
import Set from './field-set.svelte';
import Legend, { fieldLegendVariants, type FieldLegendVariant } from './field-legend.svelte';
import Group from './field-group.svelte';
import Content from './field-content.svelte';
import Label from './field-label.svelte';
import Title from './field-title.svelte';
import Description from './field-description.svelte';
import Error from './field-error.svelte';
import Separator from './field-separator.svelte';

export {
	Root,
	Set,
	Legend,
	Group,
	Content,
	Label,
	Title,
	Description,
	Error,
	Separator,
	//
	Root as Field,
	Set as FieldSet,
	Legend as FieldLegend,
	Group as FieldGroup,
	Content as FieldContent,
	Label as FieldLabel,
	Title as FieldTitle,
	Description as FieldDescription,
	Error as FieldError,
	Separator as FieldSeparator,
	fieldVariants,
	fieldLegendVariants,
	type FieldOrientation,
	type FieldLegendVariant
};
