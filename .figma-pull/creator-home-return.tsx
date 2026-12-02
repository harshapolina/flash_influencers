  const location =
    ((state.user?.profile?.fields || {}) as Record<string, string>)["Location Details:LOCATION"] ||
    "Mumbai, India";
  const activeItems = work.filter((item) => item.bucket === "active").slice(0, 3);
  const reachLabel = totalViews ? formatSocialCount(totalViews) : "—";

  return (
    <div className="screen brand-v2 creator-home-screen creator-brand-home">
      <div className="brand-market-sticky">
        <StatusBar />
        <section className="brand-market-top">
          <header>
            <button
              className="brand-market-avatar creator-market-avatar"
              type="button"
              onClick={onProfile}
              aria-label="Open profile"
            >
              {avatar ? <img src={avatar} alt="" /> : userName.slice(0, 1)}
            </button>
            <div>
              <small>
                <Icon name="pin" size={12} /> CREATOR WORKSPACE
              </small>
              <strong>
                {userName} <span>· {location}</span> <Icon name="chevron" size={13} />
              </strong>
            </div>
            <button
              className="brand-market-bell"
              type="button"
              onClick={onNotifications}
              aria-label="Open notifications"
            >
              <Icon name="bell" size={19} />
              {(work.length > 0 || campaigns.length > 0) && <i />}
            </button>
          </header>
        </section>
      </div>

      <div className="brand-market-search">
        <Icon name="search" size={20} />
        <input
          placeholder="Search opportunities, brands or campaigns"
          onKeyDown={(event) => {
            if (event.key === "Enter") onExplore();
          }}
        />
        <button type="button" onClick={onExplore} aria-label="Opportunity filters">
          <Icon name="filter" size={17} />
        </button>
      </div>

      <section className="brand-market-banner creator-market-banner">
        <div className="brand-market-banner-copy">
          <span>CREATOR COMMAND CENTRE</span>
          <h1>
            Turn your next
            <br />
            opportunity into impact.
          </h1>
          <p>
            {istGreeting()} · Available balance · <b>₹{available.toLocaleString("en-IN")}</b>
            {month > 0 ? ` · +₹${month.toLocaleString("en-IN")} this month` : ""}
          </p>
          <button type="button" className="brand-online-status" onClick={() => void toggleInstant()} disabled={availabilityBusy}>
            <span>
              <i />
              <strong>{instantOn ? "Available for brand requests" : "Hidden from Available now"}</strong>
            </span>
            <small>
              {googleConnected ? `${openDays} open · ${busyDays} busy` : todayBusy ? "Busy today" : "Average response · 12 min"}
            </small>
          </button>
          {instantError ? <p>{instantError}</p> : null}
          <div className="brand-market-mode-actions">
            <button type="button" onClick={onEarnings}>
              <Icon name="wallet" size={14} />
              {available > 0 ? "Withdraw" : "Earnings"}
            </button>
            <button type="button" className="active" onClick={onEarnings}>
              <Icon name="trending" size={14} />
              Transactions
            </button>
          </div>
        </div>
      </section>

      <SectionTitle title="Opportunities for you" action="See all" onClick={onExplore} />
      <div className="brand-market-deals">
        {(matched.length ? matched : []).map((campaign, index) => (
          <button
            key={campaign.id}
            type="button"
            onClick={() => (onOpenCampaign ? onOpenCampaign(campaign.id) : onExplore())}
          >
            <img src={portraitCreators[index % portraitCreators.length].image} alt="" />
            <div className="brand-market-deal-shade" />
            <span>{campaign.match ?? 96 - index * 3}% match</span>
            <strong>{campaign.title}</strong>
            <small>
              {campaign.brand} · {campaign.type}
            </small>
            <b>{campaign.pay}</b>
          </button>
        ))}
      </div>

      <SectionTitle title="Creator workspace" action="View work" onClick={onWork} />
      <div className="brand-market-ready creator-market-tools">
        <button type="button" onClick={onProfile}>
          <span className="creator-market-tool-icon">
            <Icon name="user" size={18} />
          </span>
          <p>
            <strong>Profile strength</strong>
            <small>{strength}% · Add one portfolio sample</small>
          </p>
          <span>{strength}%</span>
        </button>
        <button type="button" onClick={onWork}>
          <span className="creator-market-tool-icon">
            <Icon name="briefcase" size={18} />
          </span>
          <p>
            <strong>Active work</strong>
            <small>
              {activeCount ? `${activeCount} campaign${activeCount === 1 ? "" : "s"} in progress` : "No active campaigns yet"}
            </small>
          </p>
          <span>{activeCount}</span>
        </button>
        <button type="button" onClick={onAnalytics}>
          <span className="creator-market-tool-icon">
            <Icon name="trending" size={18} />
          </span>
          <p>
            <strong>Performance</strong>
            <small>{engagement} view rate · {reachLabel} reach</small>
          </p>
          <span>{engagement}</span>
        </button>
      </div>

      <SectionTitle title="Active collaborations" action="View work" onClick={onWork} />
      <div className="brand-market-deals creator-active-collaborations">
        {(activeItems.length
          ? activeItems
          : [
              {
                id: "empty-work",
                title: "No active collaboration",
                brand: "Orbitly",
                status: "Browse opportunities",
              },
            ]
        ).map((item, index) => (
          <button key={item.id} type="button" onClick={() => (item.id === "empty-work" ? onExplore() : onWork?.())}>
            <img src={portraitCreators[index % portraitCreators.length].image} alt="" />
            <div className="brand-market-deal-shade" />
            <span>ACTIVE COLLABORATION</span>
            <strong>{item.title}</strong>
            <small>{item.brand}</small>
            <b>{"status" in item ? item.status : "Open"}</b>
          </button>
        ))}
      </div>

      <SectionTitle title="This month" action="Analytics" onClick={onAnalytics} />
      <div className="brand-market-ready creator-market-tools creator-market-insights">
        <button type="button" onClick={onAnalytics}>
          <span className="creator-market-tool-icon">
            <Icon name="trending" size={18} />
          </span>
          <p>
            <strong>Content reach</strong>
            <small>{reachLabel} views across your content</small>
          </p>
          <span>{reachLabel}</span>
        </button>
        <button type="button" onClick={onEarnings}>
          <span className="creator-market-tool-icon">
            <Icon name="wallet" size={18} />
          </span>
          <p>
            <strong>Creator earnings</strong>
            <small>₹{month.toLocaleString("en-IN")} earned this month</small>
          </p>
          <span>{month >= 1000 ? `₹${(month / 1000).toFixed(1).replace(/\.0$/, "")}K` : `₹${month}`}</span>
        </button>
        <button type="button" onClick={onInbox}>
          <span className="creator-market-tool-icon">
            <Icon name="message" size={18} />
          </span>
          <p>
            <strong>Inbox</strong>
            <small>{campaigns.length} opportunities · best fit {matched[0]?.match ?? 96}%</small>
          </p>
          <span>{campaigns.length}</span>
        </button>
      </div>

      <div className="brand-market-mode-actions" style={{ margin: "8px 18px 28px" }}>
        <button type="button" onClick={onAvailability}>
          <Icon name="calendar" size={14} />
          Availability
        </button>
        <button type="button" onClick={onInbox}>
          <Icon name="message" size={14} />
          Inbox
        </button>
      </div>
    </div>
  );
