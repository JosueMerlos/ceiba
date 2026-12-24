# Access errors the API translates to problem+json (see Api::ErrorRegistry).
#
# - Pundit::NotAuthorizedError: the resource is visible but the action is not allowed => 403. Anything not visible NEVER
#   gets here: Access::RouteContextResolver answers 404 (RecordNotFound) so existence is not revealed.
# - Access::OrganizationSuspended => 403 (the principal is a member; otherwise it would have received 404).
# - AuthorizationNotPerformedError / PolicyScopingNotPerformedError and Access::UnknownPermission are deliberately NOT
#   registered: they are code bugs (an action without authorize, an undeclared permission) and surface as a generic 500
#   with the details in the log.
Rails.application.config.to_prepare do
  Api::ErrorRegistry.register(Pundit::NotAuthorizedError, status: :forbidden, code: "access.forbidden")
  Api::ErrorRegistry.register(Access::OrganizationSuspended, status: :forbidden, code: "access.organization_suspended")

  errors = Access::Invitations::Errors
  {
    errors::NotFound => [ :not_found, "invitation.not_found" ],
    errors::Expired => [ :gone, "invitation.expired" ],
    errors::Revoked => [ :gone, "invitation.revoked" ],
    errors::Accepted => [ :gone, "invitation.accepted" ],
    errors::AccountExists => [ :conflict, "invitation.account_exists" ],
    errors::EmailMismatch => [ :conflict, "invitation.email_mismatch" ],
    errors::OwnerExists => [ :conflict, "invitation.owner_exists" ],
    errors::AlreadyPending => [ :conflict, "invitation.already_pending" ],
    errors::NotPending => [ :conflict, "invitation.not_pending" ],
    errors::Busy => [ :conflict, "invitation.busy" ],
    errors::MembershipExists => [ :conflict, "membership.exists" ],
    Access::Team::Errors::OwnerLocked => [ :unprocessable_content, "membership.owner_locked" ],
    Access::Team::Errors::NameMismatch => [ :unprocessable_content, "ownership.name_mismatch" ],
    Access::Team::Errors::RecipientInvalid => [ :unprocessable_content, "ownership.recipient_invalid" ],
    Access::ApiKeys::Errors::LimitReached => [ :conflict, "api_key.limit_reached" ],
    Access::ApiKeys::Errors::NotRotatable => [ :conflict, "api_key.not_rotatable" ]
  }.each { |error, (status, code)| Api::ErrorRegistry.register(error, status:, code:) }
end
