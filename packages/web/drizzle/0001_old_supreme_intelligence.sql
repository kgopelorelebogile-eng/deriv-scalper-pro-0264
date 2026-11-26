CREATE TABLE `deriv_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`session_key` text NOT NULL,
	`account_id` text NOT NULL,
	`status` text NOT NULL,
	`since` integer NOT NULL,
	`deadline` integer NOT NULL,
	`target_cents` integer NOT NULL,
	`max_contracts` integer NOT NULL,
	`checked` integer NOT NULL
);
