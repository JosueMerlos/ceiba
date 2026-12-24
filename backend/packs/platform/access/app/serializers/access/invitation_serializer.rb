module Access
  # Fields match components.schemas.Invitation EXACTLY. Never the token or its digest.
  class InvitationSerializer < Api::Serializer
    attributes :id, :email, :full_name, :role_key, :scope_level, :company_id, :branch_id, :status, expires_at: :iso8601
  end
end
