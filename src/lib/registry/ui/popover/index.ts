import Root from './popover.svelte';
import Trigger from './popover-trigger.svelte';
import Close from './popover-close.svelte';
import Content, { floatingSurface } from './popover-content.svelte';
import Header from './popover-header.svelte';
import Title from './popover-title.svelte';
import Description from './popover-description.svelte';

export {
	Root,
	Trigger,
	Close,
	Content,
	Header,
	Title,
	Description,
	//
	Root as Popover,
	Trigger as PopoverTrigger,
	Close as PopoverClose,
	Content as PopoverContent,
	Header as PopoverHeader,
	Title as PopoverTitle,
	Description as PopoverDescription,
	floatingSurface
};
