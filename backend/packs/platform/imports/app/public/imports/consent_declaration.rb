module Imports
  # The confirmer of a batch declared holding the evidence of its people's consent: whom it is attributed to and which
  # batch is the evidence. An importer gets one only for a batch confirmed with that declaration.
  ConsentDeclaration = Data.define(:import_batch_id, :declared_by_id)
end
