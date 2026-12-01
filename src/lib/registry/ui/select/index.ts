import Root from './select.svelte';
import Trigger, { selectTriggerVariants, type SelectSize } from './select-trigger.svelte';
import Value from './select-value.svelte';
import Icon from './select-icon.svelte';
import Content from './select-content.svelte';
import Item from './select-item.svelte';
import Group from './select-group.svelte';
import GroupHeading from './select-group-heading.svelte';
import Separator from './select-separator.svelte';
import ScrollUpButton from './select-scroll-up-button.svelte';
import ScrollDownButton from './select-scroll-down-button.svelte';
import Native from './native-select.svelte';
import NativeOption from './native-select-option.svelte';
import NativeOptGroup from './native-select-opt-group.svelte';

export {
	Root,
	Trigger,
	Value,
	Icon,
	Content,
	Item,
	Group,
	GroupHeading,
	Separator,
	ScrollUpButton,
	ScrollDownButton,
	Native,
	NativeOption,
	NativeOptGroup,
	//
	Root as Select,
	Trigger as SelectTrigger,
	Value as SelectValue,
	Icon as SelectIcon,
	Content as SelectContent,
	Item as SelectItem,
	Group as SelectGroup,
	GroupHeading as SelectGroupHeading,
	Separator as SelectSeparator,
	ScrollUpButton as SelectScrollUpButton,
	ScrollDownButton as SelectScrollDownButton,
	Native as NativeSelect,
	NativeOption as NativeSelectOption,
	NativeOptGroup as NativeSelectOptGroup,
	selectTriggerVariants,
	type SelectSize
};
