import Root from './dialog.svelte';
import Trigger from './dialog-trigger.svelte';
import Close from './dialog-close.svelte';
import CloseButton from './dialog-close-button.svelte';
import Overlay from './dialog-overlay.svelte';
import Content from './dialog-content.svelte';
import Header from './dialog-header.svelte';
import Footer from './dialog-footer.svelte';
import Title from './dialog-title.svelte';
import Description from './dialog-description.svelte';
import { dialogVariants } from './dialog-variants.js';

export {
	Root,
	Trigger,
	Close,
	CloseButton,
	Overlay,
	Content,
	Header,
	Footer,
	Title,
	Description,
	//
	Root as Dialog,
	Trigger as DialogTrigger,
	Close as DialogClose,
	CloseButton as DialogCloseButton,
	Overlay as DialogOverlay,
	Content as DialogContent,
	Header as DialogHeader,
	Footer as DialogFooter,
	Title as DialogTitle,
	Description as DialogDescription,
	dialogVariants
};
