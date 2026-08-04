# Rewriting History with Git Rebase

Interactive rebase (`git rebase -i`) lets you rewrite a branch's commit
history before sharing it: squash small fixup commits together, reorder
commits, edit old commit messages, or drop commits entirely. It opens an
editor listing each commit with a command next to it, such as pick, squash,
reword, or drop, which you edit and save to apply.

Rebase differs from merge because it replays your commits on top of a new
base instead of creating a merge commit that ties two histories together.
That produces a linear history, which is easier to read, but it also rewrites
commit hashes. Never rebase commits that other people have already pulled,
since it forces everyone downstream to reconcile a rewritten history.
