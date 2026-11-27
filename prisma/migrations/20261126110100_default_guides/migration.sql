-- Starter guides for Home. Data only; they can be edited or removed in the app.
INSERT INTO `guides` (`title`, `description`, `steps`, `audience`, `sort_order`, `is_active`, `created_by`, `updated_at`) VALUES
('Set up the system',
 'The records everything else is built on, in the order they depend on each other.',
 JSON_ARRAY(
   JSON_OBJECT('id', 's1', 'title', 'Map your organization', 'description', 'Add the company, its plants, lines and work centers. Every other record points at one of these.', 'link', '/foundation/organization'),
   JSON_OBJECT('id', 's2', 'title', 'Add employees and roles', 'description', 'Create accounts for the people who will use the system, and give each a role.', 'link', '/settings/users'),
   JSON_OBJECT('id', 's3', 'title', 'Register your assets', 'description', 'Machines, moulds and tools, each placed in the work center where it runs.', 'link', '/assets/registry'),
   JSON_OBJECT('id', 's4', 'title', 'Add materials', 'description', 'Raw materials and components, with their units of measure.', 'link', '/materialmaster'),
   JSON_OBJECT('id', 's5', 'title', 'Add products', 'description', 'The items you make and sell.', 'link', '/productmaster'),
   JSON_OBJECT('id', 's6', 'title', 'Give each product a bill of material', 'description', 'What goes into one unit, and how much of it.', 'link', '/bill-of-material'),
   JSON_OBJECT('id', 's7', 'title', 'Define the routing', 'description', 'The operations a product goes through, and the work centers that do them.', 'link', '/routing')
 ),
 NULL, 1, true, 'System', CURRENT_TIMESTAMP(3)),
('Run production',
 'From an order to finished goods, the way a normal day goes.',
 JSON_ARRAY(
   JSON_OBJECT('id', 's1', 'title', 'Create a production order', 'description', 'What to make, how many, and by when. It is approved before work is planned.', 'link', '/production-order'),
   JSON_OBJECT('id', 's2', 'title', 'Plan the work orders', 'description', 'Split the order into work orders, put people and machines on each operation, then release them.', 'link', '/workorder'),
   JSON_OBJECT('id', 's3', 'title', 'Check the materials', 'description', 'Make sure what each work order needs is available before it starts.', 'link', '/material-planning'),
   JSON_OBJECT('id', 's4', 'title', 'Dispatch to the floor', 'description', 'Send released work to the lines in the order it should run.', 'link', '/dispatching'),
   JSON_OBJECT('id', 's5', 'title', 'Run it on the operator terminal', 'description', 'Operators start jobs, post output and report downtime or problems as they happen.', 'link', '/execution/operator-terminal'),
   JSON_OBJECT('id', 's6', 'title', 'Inspect the quality', 'description', 'Inspections follow the quality plan; failed results hold the work.', 'link', '/quality/plans'),
   JSON_OBJECT('id', 's7', 'title', 'Review the output', 'description', 'See what was made against what was planned.', 'link', '/reports/production-output')
 ),
 NULL, 2, true, 'System', CURRENT_TIMESTAMP(3)),
('Make your first dashboard',
 'A board of the charts you check every day, shared with your team.',
 JSON_ARRAY(
   JSON_OBJECT('id', 's1', 'title', 'Create a dashboard', 'description', 'Start blank, or from a template such as Plant overview.', 'link', '/dashboard'),
   JSON_OBJECT('id', 's2', 'title', 'Add a chart', 'description', 'Give it a title, pick the data, and choose what to group it by.', 'link', NULL),
   JSON_OBJECT('id', 's3', 'title', 'Arrange the board', 'description', 'Drag a chart by its title to move it; drag its corner to resize it.', 'link', NULL),
   JSON_OBJECT('id', 's4', 'title', 'Share it', 'description', 'Add people who can view or edit it, or open it to everyone.', 'link', NULL)
 ),
 NULL, 3, true, 'System', CURRENT_TIMESTAMP(3));
