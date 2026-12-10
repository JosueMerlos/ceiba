module Imports
  # What an importer's `apply` returns for a row it wrote but with something the file asked for that did not happen:
  # `status` as the bare symbol would be, and `notices` ({header => code}) kept in the row's error_codes.
  AppliedRow = Data.define(:status, :notices)
end
