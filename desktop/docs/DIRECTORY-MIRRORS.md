# Read edited request mirrors

Settings > Directory / Git snapshot > Read request mirrors into import review.

Export a reviewed directory snapshot into a new/empty folder first. Edit request JSON under requests/ using an external editor. Read request mirrors reconciles the mirror files against workspace.json by exact request ID, then opens the full ordinary import review. It never imports, sends, saves, commits or writes source files automatically.

Requests missing from the mirror stay in the baseline. New IDs add requests. Existing IDs replace baseline request data in the preview. Folder/name fields come from JSON, not disk paths. Workspace environments are retained. To update existing editor requests, explicitly choose exact folder/name/protocol merge and review each changed field; a changed identity may add a copy instead. Nothing is deleted. After Apply, Save remains separate. Review credential exclusions and private body values before applying/sharing.

Strict plain UTF8 JSON files only, no symlinks/scripts. Requires valid format marker and workspace.json. Bounds:1000 mirror files/combined requests,3000 tree entries,depth14 directories,1MB per file,4MB total/combined preview. Duplicate IDs, invalid requests, invalid UTF8 and unsupported file types refuse the entire preview. Marker indicates format, not source authenticity. No automatic sync, Git operations, file renames or deletion reconciliation.

Validation: unit edited/add/missing-retain/duplicate/symlink tests; actual UI export -> external JSON edit and one mirror removal -> read -> exact field review -> apply -> explicit HTTP send -> save -> restart/reload -> explicit send. Source files unchanged, no implicit network requests. Screenshot review and restored wire result inspected. First UI test waited for incorrect capitalized save notice; actual save had succeeded. Corrected selector and full rerun passed.
