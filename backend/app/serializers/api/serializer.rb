module Api
  # Base for API serializers: `class Tenancy::OrganizationSerializer < Api::Serializer`. One serializer per
  # representation (summary, detail...), never one with conditionals. Unlisted fields do NOT go out: adding a field is a
  # decision visible in the diff AND in the contract (rswag validates with a strict schema and CI regenerates
  # openapi/v1.yaml).
  class Serializer
    include Alba::Resource

    # Masked unless the principal says otherwise, so a caller that forgets who is asking leaks nothing.
    def self.masks_pii? = !(Current.principal.respond_to?(:masks_pii?) && !Current.principal.masks_pii?)
  end
end
