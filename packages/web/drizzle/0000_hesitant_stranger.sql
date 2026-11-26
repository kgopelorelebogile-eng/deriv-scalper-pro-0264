CREATE TABLE `deriv_orders` (
	`key` text PRIMARY KEY NOT NULL,
	`account` text NOT NULL,
	`created` integer NOT NULL,
	`result_id` text
);
--> statement-breakpoint
CREATE TABLE `deriv_sessions` (
	`key` text PRIMARY KEY NOT NULL,
	`encrypted` text NOT NULL,
	`expires` integer NOT NULL
);
