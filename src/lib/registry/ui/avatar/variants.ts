import type { VariantProps } from 'tailwind-variants';
import { tv } from '#lib/utils.js';

/*
 * Sizes shared by Avatar and AvatarGroupCount. Each writes --avatar-size, which the group
 * reads for its overlap and cut-out, so a group can never disagree with its avatars.
 * Initials are 600 in the system's type: caption at 24, label at 32/36 (the header's „SL“),
 * title at 48.
 */
export const avatarSizeVariants = tv({
	variants: {
		size: {
			/** 24px: inline in a sentence or a card's sub line („Lena“ next to a shared entry). */
			xs: 'size-6 text-caption font-semibold [--avatar-size:24px]',
			/** 32px: list rows and groups. */
			sm: 'size-8 text-label tracking-[0.02em] [--avatar-size:32px]',
			/** 36px: the account in the header, next to the segmented control. */
			default: 'size-9 text-label tracking-[0.02em] [--avatar-size:36px]',
			/** 48px: a person's own sheet or a sharing picker. */
			lg: 'size-12 text-title font-semibold [--avatar-size:48px]'
		}
	},
	defaultVariants: { size: 'default' }
});

export type AvatarSize = VariantProps<typeof avatarSizeVariants>['size'];
