module Access
  module Team
    # The team screen: the people and pending invitations within the viewer's reach, and the roles they can give. A
    # support session reads it with the addresses masked and may do nothing. The number of queries does not grow with the team.
    class Directory
      # `memberships`: the ones the viewer may read, already scoped by the policy.
      def self.call(viewer, memberships:) = new(viewer, memberships:).call

      def initialize(viewer, memberships:)
        @memberships = memberships
        @reach = viewer.reach("platform.membership.read")
        @support = viewer.masks_pii?
        @own = @support ? [] : GrantableRoles.memberships_of(viewer.id)
        @companies = Tenancy::Directory.companies.order(:name).to_a
        @branches = Tenancy::Directory.branches.order(:name).to_a
      end

      def call = { members:, invitations:, grantable: }

      private

      def members
        rows = @memberships.includes(:role).to_a
        users = ::Identity::UserDirectory.summaries(rows.map(&:user_id).uniq)
        enabled = ::Identity::UserTwoFactor.enabled_ids(users.keys)
        required = required_ids(users.keys)

        rows.group_by(&:user_id).map do |user_id, memberships|
          user = users.fetch(user_id)
          { user_id:, full_name: user.full_name, email: email(user.email), two_factor_enabled: enabled.include?(user_id),
            two_factor_required: required.include?(user_id), memberships: memberships.map { membership(it) } }
        end.sort_by { it[:full_name].downcase }
      end

      # From every role the person holds in this organization, not only those the viewer may read; never from another's.
      def required_ids(user_ids)
        Membership.joins(:role).where(user_id: user_ids, roles: { key: SecondFactorRoles::KEYS }).pluck(:user_id).to_set
      end

      def invitations
        pending = Invitation.pending_or_expired.includes(:role).order(:created_at).to_a
        visible = pending.select { @reach.covers?(company_id: it.company_id, branch_id: it.branch_id) }
        senders = Membership.where(user_id: visible.map(&:invited_by_id)).includes(:role).group_by(&:user_id)

        visible.map do |invitation|
          attributes = InvitationSerializer.new(invitation).serializable_hash.symbolize_keys
          attributes[:status] = "lapsed" if lapsed?(invitation, senders.fetch(invitation.invited_by_id, []))
          attributes.merge(email: email(invitation.email), **place(invitation), manageable: manageable?(invitation, invitation.role_key))
        end
      end

      # The link is already dead when its sender could no longer send it. An operator's is not rechecked.
      def lapsed?(invitation, sender)
        invitation.invited_by_type == "user" &&
          GrantableRoles.from(sender, company_id: invitation.company_id, branch_id: invitation.branch_id).exclude?(invitation.role_key)
      end

      def membership(record)
        { id: record.id, role_key: record.role.key, scope_level: record.scope_level, company_id: record.company_id,
          branch_id: record.branch_id, **place(record), manageable: manageable?(record, record.role.key) }
      end

      # Every place where the viewer can give some role.
      def grantable
        places = [ [ nil, nil ] ] + @companies.map { [ it, nil ] } + @branches.map { |branch| [ companies_by_id[branch.company_id], branch ] }

        places.filter_map do |company, branch|
          role_keys = GrantableRoles.from(@own, company_id: company&.id, branch_id: branch&.id)
          next if role_keys.empty?

          { company_id: company&.id, company_name: company&.name, branch_id: branch&.id, branch_name: branch&.name, role_keys: }
        end
      end

      def manageable?(record, role_key)
        GrantableRoles.from(@own, company_id: record.company_id, branch_id: record.branch_id).include?(role_key)
      end

      def place(record)
        { company_name: companies_by_id[record.company_id]&.name, branch_name: branches_by_id[record.branch_id]&.name }
      end

      def email(value) = @support ? ::Api::PiiMask.email(value) : value

      def companies_by_id = @companies_by_id ||= @companies.index_by(&:id)
      def branches_by_id = @branches_by_id ||= @branches.index_by(&:id)
    end
  end
end
