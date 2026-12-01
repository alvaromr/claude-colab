# 13. Only what the engine's tests cannot reach goes untested

- **Practice set aside:** every behaviour starts as a failing test, for the code `claude plugin test` cannot reach.
- **Why:** the engine's test kit mounts only the engine's own components, so it cannot raise a site of the mod's own,
  such as the row `colab.context` that the terminal draws. Such code is cut down to the bare hook the kit cannot reach,
  which hands all its work to a function the tests reach another way: the context row's hook is one line that calls
  `roomRow`, which the inbox row's tests cover whole. A real session checks the hook itself.
- **Decided by:** the owner, who set the rule: isolate what cannot be tested, and leave untested only that.
