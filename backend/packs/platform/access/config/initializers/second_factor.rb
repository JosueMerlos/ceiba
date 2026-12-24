# Identity asks who must sign in with a second factor; roles are known here.
Rails.application.config.to_prepare do
  Identity::SecondFactorRequirement.resolver = ->(user_id) do
    Access::MembershipDirectory.holds_role?(user_id, Access::SecondFactorRoles::KEYS)
  end
end
